import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=text=>`sha256:${createHash('sha256').update(text).digest('hex')}`;
function replaceOnce(source,from,to) {
  assert.equal(source.split(from).length,2,`instrumentation anchor must occur exactly once: ${from}`);
  return source.replace(from,to);
}
export async function buildContactFixtureExecutable(payload, settings={}) {
  const allowed=['resultWords','jitterSeed','candidateMode','maxAcceptedEvents'];
  assert.ok(Object.keys(settings).every(key=>allowed.includes(key)),'unknown contact fixture setting');
  const config={resultWords:settings.resultWords??Array(32).fill(200),jitterSeed:settings.jitterSeed??7,
    candidateMode:settings.candidateMode??'action',maxAcceptedEvents:settings.maxAcceptedEvents??1};
  assert.ok(Array.isArray(config.resultWords)&&config.resultWords.length>0&&config.resultWords.length<=65536);
  assert.ok(config.resultWords.every(word=>Number.isInteger(word)&&word>=0&&word<=0xffffffff));
  assert.ok(Number.isInteger(config.jitterSeed)&&config.jitterSeed>=0&&config.jitterSeed<=0xffffffff);
  assert.ok(['action','morph','all'].includes(config.candidateMode));
  assert.ok(Number.isInteger(config.maxAcceptedEvents)&&config.maxAcceptedEvents>0&&config.maxAcceptedEvents<=config.resultWords.length);
  const entry=payload.executables.find(e=>e.logicalModule==='subsystems/adventure-map.mjs');
  assert.ok(entry,'canonical adventure-map executable');
  const options={absWorkingDir:root,entryPoints:[`${root}systems/adventure-map/subsystem.mjs`],bundle:true,
    format:'esm',platform:'browser',target:'chrome140',sourcemap:false,write:false};
  const baseline=(await build(options)).outputFiles[0].text;
  assert.equal(sha(baseline),entry.contentVersion,'fixture must start from exact staged executable sources');
  const patched=await build({...options,plugins:[{name:'m83-test-only-contact-observation',setup(plugin){
    plugin.onLoad({filter:/[\\/]systems[\\/]adventure-map[\\/](contact-runtime|subsystem)\.mjs$/},async args=>{
      let contents=await readFile(args.path,'utf8');
      if(args.path.endsWith('contact-runtime.mjs')) {
        contents=replaceOnce(contents,"import { createContactRandom }", "import { createContactRandomSequence, createContactRandom }");
        contents=`import {createWorkerContactFixture} from '../../test/m83-contact-worker-fixture.mjs';\nconst fixture=createWorkerContactFixture(${JSON.stringify(config)});\n`+contents;
        contents=replaceOnce(contents,'  if (!resultRandom || !jitterRandom) {',
          "  resultRandom ??= createContactRandomSequence({id:'fixture:result',words:fixture.config.resultWords});\n  jitterRandom ??= createContactRandom({id:'fixture:jitter',seed:fixture.config.jitterSeed});\n  if (!resultRandom || !jitterRandom) {");
        contents=replaceOnce(contents,'      const result = stepContactTick(base,',
          '      const probe=fixture.prepare({base,frame,candidates,movement,presentation,skillPlan,ready});\n      const result = stepContactTick(base,');
        contents=replaceOnce(contents,'      state=result.state;transitions=new WeakMap();',
          '      fixture.record(probe,{result,nextMovement,presentation});\n      state=result.state;transitions=new WeakMap();');
      } else contents=replaceOnce(contents,'          if (presentation.activeBody.key!==previousBodyKey) contactRuntime.bodyChanged();',
        '          globalThis.__m83ContactFixture.afterTick(presentation,movementState);\n          if (presentation.activeBody.key!==previousBodyKey) contactRuntime.bodyChanged();');
      return {contents,loader:'js'};
    });
  }}]});
  const source=patched.outputFiles[0].text;
  const manifest={canonicalExecutableVersion:entry.contentVersion,testExecutableVersion:sha(source),config,
    deviations:['explicit test result tape and jitter seed (see config)','candidate input isolated until configured armed window; event limit from config',
      'one real candidate translated to intersect real player reference box; rendered mob is not relocated',
      'bounded Worker-local pre/post-contact and post-skill tick trace'],productionAbiChanges:false};
  entry.source=source;entry.contentVersion=sha(source);
  return manifest;
}
export async function findContactFixtureWorker(page) {
  for(const worker of page.workers()) {
    if(await worker.evaluate(()=>Boolean(globalThis.__m83ContactFixture)).catch(()=>false))return worker;
  }
  throw Error('instrumented business Worker not found');
}
