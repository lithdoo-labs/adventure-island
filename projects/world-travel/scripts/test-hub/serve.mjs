/** Local-only staging preview with the product's actual Service Worker scope. */
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const prefix='/pwa/world-travel/';
export function createGameServer(directory=fileURLToPath(new URL('../../dist/staging/adventure-island/',import.meta.url))){
const root=resolve(directory);
return createServer(async(req,res)=>{
 const route=new URL(req.url,'http://localhost').pathname;
 if(route==='/'){res.writeHead(302,{location:prefix}).end();return;}
 if(route==='/lrss'||route.startsWith('/lrss/')||route==='/play'||route.startsWith('/play/')){res.writeHead(410,{'content-type':'text/plain; charset=utf-8'}).end('Retired prototype. Open / for the original game.');return;}
 try{const url=new URL(req.url,'http://localhost'),name=decodeURIComponent(url.pathname.slice(prefix.length))||'index.html',path=resolve(root,name);
  const inside=relative(root,path);
  if(!url.pathname.startsWith(prefix)||!inside||inside.startsWith('..')||isAbsolute(inside)){res.writeHead(404).end();return;}
  const file = await stat(path);
  if(!file.isFile()){res.writeHead(404).end();return;}
  const type=name.endsWith('.bin')?'application/octet-stream':/\.m?js$/.test(name)?'text/javascript':name.endsWith('.html')?'text/html':name.endsWith('.png')?'image/png':'application/json';
  // LoomRealm validates the launch and shell as public assets, even in local previews.
  const cache = ['service-worker.js','installation-bundle.json'].includes(name) ? 'no-store' : 'no-cache';
  res.writeHead(200,{'content-type':type,'content-length':file.size,'cache-control':cache});createReadStream(path).on('error',()=>res.destroy()).pipe(res);
 }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const index=process.argv.indexOf('--port'),port=index<0?4173:Number(process.argv[index+1]);
 if(!Number.isSafeInteger(port)||port<1||port>65535)throw new TypeError('invalid port');
 createGameServer().listen(port,'127.0.0.1',()=>console.log(`Adventure Island: http://127.0.0.1:${port}/`));
}
