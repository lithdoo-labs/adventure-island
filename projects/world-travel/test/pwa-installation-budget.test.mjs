import test from 'node:test';
import assert from 'node:assert/strict';
import {assertInstallationBudget} from '../scripts/pwa/assert-installation-budget.mjs';
import {MAX_CONTENT_ENTRIES,MAX_OBJECT_BYTES} from '../../../frameworks/loom-realm/apps/pwa/src/installation-limits.mjs';
const payload=()=>({gameEntryText:'{}',launchManifestText:'{}',executables:[{source:'export default 1'}],content:[]});
test('product prewrite gate accepts the full 5076-entry closure and rejects count/byte excess',()=>{
 const p=payload();p.content=Array.from({length:5076},()=>({body:'e30='}));assert.equal(assertInstallationBudget(p).contentCount,5076);
 p.content=Array.from({length:MAX_CONTENT_ENTRIES+1},()=>({body:'e30='}));assert.throws(()=>assertInstallationBudget(p),/Content entry limit/);
 p.content=[];p.executables=[{source:'x'.repeat(MAX_OBJECT_BYTES+1)}];assert.throws(()=>assertInstallationBudget(p),/object exceeds/);
});
