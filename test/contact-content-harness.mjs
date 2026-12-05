/** Real skill/contact content for Subsystem tests; no fabricated runtime plans. */
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {buildCanonicalAdventureSkillContent} from '../scripts/pwa/read-adventure-skill-content.mjs';
const {entries}=await buildCanonicalAdventureSkillContent();
const byKey=new Map(entries.map(entry=>[`${entry.namespace}/${entry.key}`,entry.bytes]));
export const attackContentRecord = (namespace, key) => namespace === 'struct.AdventurePlayerAttackPlan' && key === 'm84.player-attack'
  ? { value: JSON.parse(byKey.get(`${namespace}/${key}`).toString('utf8')) } : null;
export const contactContent={
  async group(_database,namespace,key) {
    const bytes=byKey.get(`${namespace}/${key}`) ?? await readFile(new URL(`../content/[FSDB]adventure/[group]${namespace}/${key}.jsonl`,import.meta.url));
    return {rows:bytes.toString('utf8').trim().split(/\r?\n/).map(JSON.parse)};
  },
  async resource(_database,namespace,key) {
    const bytes=byKey.get(`${namespace}/${key}`) ?? await readFile(new URL(`../content/[FSDB]adventure/[resource]${namespace.replace('resource.','')}/${key}.png`,import.meta.url));
    return {contentVersion:`sha256:${createHash('sha256').update(bytes).digest('hex')}`};
  },
};
