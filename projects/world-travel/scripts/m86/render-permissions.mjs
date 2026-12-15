/** Regenerate the component permission tables only from a verified complete v2 candidate. */
import { readFile, writeFile } from 'node:fs/promises';
import { prepareReferenceSkills } from './prepare-reference-skills.mjs';

const { maps } = await prepareReferenceSkills(process.argv[2]);
const effects = new Map(), bodies = new Map();
for (const map of maps.values()) for (const template of map.templates) {
  for (const binding of template.skillBindings) {
    const body = binding.clips.body.frames.map(f => [f.resource.key, f.resource.contentVersion, f.width, f.height]);
    const action = template.templateId + '/' + binding.action;
    if (bodies.has(action) && JSON.stringify(bodies.get(action)) !== JSON.stringify(body)) throw Error('ambiguous body ' + action);
    bodies.set(action, body);
    for (const [branch, clip] of Object.entries(binding.clips)) {
      if (branch === 'body') continue;
      for (const f of clip.frames) effects.set(f.resource.key, [f.resource.contentVersion, f.width, f.height]);
    }
  }
}
if (!bodies.size || !effects.size) throw Error('missing complete render permissions');
async function emit(path, name, records, check) {
  const rows = [...records.keys()].sort().map(k => '  [' + JSON.stringify(k) + ', ' + JSON.stringify(records.get(k)) + ']');
  const extension = name === 'skillBodies' ? 'prairieBodies' : 'prairieEffects';
  const factory = extension.replace('prairie','factory');
  const source = "import { " + factory + " } from './factory-skill.mjs';\n"
    + "import { " + extension + " } from './prairie-skill.mjs';\n"
    + '// Generated from verified M8.6 bindings by scripts/m86/render-permissions.mjs.\n'
    + 'const ' + name + ' = new Map([\n  ...' + factory + ',\n  ...' + extension + ',\n' + rows.join(',\n') + '\n]);\n\n' + check + '\n';
  const destination = new URL('../../../../src/presentation/components/' + path, import.meta.url);
  if (process.argv.includes('--check')) {
    if ((await readFile(destination,'utf8')).replace(/\r\n/gu,'\n') !== source) throw Error('stale skill permissions: ' + path);
  } else await writeFile(destination,source);
}
await emit('ms-mob/src/skill-body-permissions.mjs', 'skillBodies', bodies,
  `export function permittedSkillBody(template, name, frames) {
  const rows = skillBodies.get(template + '/' + name);
  return rows && rows.length === frames?.length && rows.every(([key, version, width, height], i) => {
    const f = frames[i];
    return f?.resource?.key === key && f.resource.contentVersion === version && f.width === width && f.height === height;
  });
}`);
await emit('ms-skill-visual/src/mob-skill-permissions.mjs', 'skillImages', effects,
  `export function permittedMobSkillImage(frame) {
  const ref = frame?.resource, row = ref?.namespace === 'resource.MobSkill' && skillImages.get(ref.key);
  return !!row && row[0] === ref.contentVersion && row[1] === frame.width && row[2] === frame.height;
}`);
