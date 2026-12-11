import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertExecutableGraph, bundleExecutableSource, SKILL_VISUAL_SCRIPT_KEY, SKILL_VISUAL_SCRIPT_PATH } from '../pwa/build-installation-bundle.mjs';

// The final local v5 package uses the production subsystem and generated classic renderer.
// `gameRoot` is where both are read from; the from-source pipeline passes its source view.
export async function buildHandoffOverlay(payload,{gameRoot=process.cwd()}={}) {
  const executable = payload.executables.find(e => e.logicalModule === 'subsystems/adventure-map.mjs');
  const component = payload.content.find(e => e.key === SKILL_VISUAL_SCRIPT_KEY);
  assert.ok(component && executable);
  const source = await bundleExecutableSource(gameRoot,join(gameRoot,'systems/adventure-map/subsystem.mjs'),executable.logicalModule);
  assertExecutableGraph([{logicalModule:executable.logicalModule,source}]);
  const contentVersion = 'sha256:'+createHash('sha256').update(source).digest('hex');
  const body = (await readFile(join(gameRoot,SKILL_VISUAL_SCRIPT_PATH))).toString('base64');
  return {...payload,
    executables:payload.executables.map(e=>e===executable?{...e,source,contentVersion}:e),
    content:payload.content.map(e=>e===component?{...e,body}:e)};
}
