import {execFileSync} from 'node:child_process';
const git=(cwd,args)=>execFileSync('git',['-C',cwd,...args],{stdio:['ignore','pipe','pipe']});
/** Paths from Git diff must be relative to the same game root used by readFile. */
export function changedGameContentPaths(gameRoot){
  return git(gameRoot,['diff','--relative','--name-only','-z','--','content']).toString('utf8').split('\0').filter(Boolean);
}
export function readHeadGameFile(gameRoot,path){
  if(!path.startsWith('content/')||path.split('/').includes('..'))throw new TypeError('Expected a game Content path');
  try{return git(gameRoot,['show','HEAD:./'+path]);}
  catch{return git(gameRoot,['show','HEAD:'+path]);} // Before the root-to-project migration is committed.
}
