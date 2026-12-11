import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assembleMeasurement } from './cost-candidate.mjs';
import { probeLocalInstall } from './cost-install-probe.mjs';
import { auditScenes } from './cost-scenes.mjs';
import { buildHandoffOverlay } from './build-handoff-overlay.mjs';

// Run from the repository root. Every build receives a fresh local output directory.
const args=process.argv.slice(2);
const final=args[0]==='--final';
const handoff=final||args[0]==='--handoff';
if(handoff)args.shift();
const [baseFile='dist/adventure-island-installation-bundle.json',
  candidateFile='.work/m8.6-dr02/complete-skills-v2.json']=args;
assert.ok(args.length<=2,'usage: audit-publication-cost.mjs [--final|--handoff] [base-file [candidate-file]]');
const {base,installed,directory,installation}=await assembleMeasurement(baseFile,candidateFile,handoff?buildHandoffOverlay:null);
const browser=await probeLocalInstall(join(directory,'staging'),installation.bundleId);
assert.equal(browser.contentIndexEntries,installation.contentCount+1); // includes the game entry
assert.equal(browser.executables,installation.executableCount);
const {maps,pairs,issues,...accounting}=await auditScenes(base,installed,{handoff});
if(final){assert.ok(maps.every(m=>m.admitted));assert.equal(issues.length,0);}
const metadata={schemaVersion:1,installation,browser,...accounting};
// One row per line keeps a changed map or pair visible in source-control diffs.
const lines=JSON.stringify(metadata,null,2).slice(0,-2);
const rows=values=>values.map(value=>'    '+JSON.stringify(value)).join(',\n');
const evidence=lines+',\n  "maps": [\n'+rows(maps)+'\n  ],\n  "issues": [\n'+rows(issues)+
  '\n  ],\n  "pairs": [\n'+rows(pairs)+'\n  ]\n}\n';
const output=join(directory,final?'M8.6-DR07-FINAL.json':handoff?'M8.6-DR07-HANDOFF.json':'M8.6-DR07-COSTS.json');
await writeFile(output,evidence,{flag:'wx'});
console.log(JSON.stringify({output,maps:maps.length,pairs:pairs.length,issues:issues.length,
  manifestOverflows:issues.filter(row=>row.manifestExcess>0).length,installationBytes:installation.conservativeInstallationBytes}));
